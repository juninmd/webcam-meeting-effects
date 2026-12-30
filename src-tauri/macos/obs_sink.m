// Envia quadros à câmera virtual do OBS (extensão CoreMediaIO, macOS 13+) pela entrada
// que ela oferece a outros programas. Chamado sempre sob o Mutex do lado Rust.
#import <Accelerate/Accelerate.h>
#import <CoreMedia/CoreMedia.h>
#import <CoreMediaIO/CMIOHardware.h>
#import <CoreVideo/CoreVideo.h>
#import <Foundation/Foundation.h>

// Formato anunciado pela extensão.
static const size_t OUT_W = 1920, OUT_H = 1080;

static CMIODeviceID gDevice;
static CMIOStreamID gStream;
static CMSimpleQueueRef gQueue;
static CVPixelBufferPoolRef gPool;

static CMIOObjectPropertyAddress property(CMIOObjectPropertySelector selector) {
  return (CMIOObjectPropertyAddress){selector, kCMIOObjectPropertyScopeGlobal, kCMIOObjectPropertyElementMain};
}

static NSData *read_array(CMIOObjectID object, CMIOObjectPropertySelector selector) {
  CMIOObjectPropertyAddress at = property(selector);
  UInt32 size = 0, used = 0;
  if (CMIOObjectGetPropertyDataSize(object, &at, 0, NULL, &size) != noErr || size == 0) return nil;
  NSMutableData *data = [NSMutableData dataWithLength:size];
  if (CMIOObjectGetPropertyData(object, &at, 0, NULL, size, &used, data.mutableBytes) != noErr) return nil;
  data.length = used;
  return data;
}

static CMIODeviceID find_device(void) {
  NSData *list = read_array(kCMIOObjectSystemObject, kCMIOHardwarePropertyDevices);
  const CMIOObjectID *ids = list.bytes;
  for (size_t i = 0; i < list.length / sizeof(CMIOObjectID); i++) {
    CMIOObjectPropertyAddress at = property(kCMIOObjectPropertyName);
    CFStringRef raw = NULL;
    UInt32 used = 0;
    if (CMIOObjectGetPropertyData(ids[i], &at, 0, NULL, sizeof(raw), &used, &raw) != noErr || !raw) continue;
    NSString *name = CFBridgingRelease(raw);
    if ([name isEqualToString:@"OBS Virtual Camera"]) return ids[i];
  }
  return 0;
}

static void queue_changed(CMIOStreamID stream, void *token, void *context) {}

void me_sink_close(void) {
  if (gStream) CMIODeviceStopStream(gDevice, gStream);
  if (gQueue) CFRelease(gQueue);
  if (gPool) CVPixelBufferPoolRelease(gPool);
  gDevice = 0; gStream = 0; gQueue = NULL; gPool = NULL;
}

int me_sink_open(void) {
  @autoreleasepool {
    CMIODeviceID device = find_device();
    if (!device) return 1;
    NSData *streams = read_array(device, kCMIODevicePropertyStreams);
    if (streams.length < 2 * sizeof(CMIOStreamID)) return 2;  // versão antiga, sem entrada
    gDevice = device;
    gStream = ((const CMIOStreamID *)streams.bytes)[1];       // 0 = saída, 1 = entrada
    if (CMIOStreamCopyBufferQueue(gStream, queue_changed, NULL, &gQueue) != noErr || !gQueue) { me_sink_close(); return 3; }
    if (CMIODeviceStartStream(gDevice, gStream) != noErr) { me_sink_close(); return 4; }
    NSDictionary *attributes = @{
      (id)kCVPixelBufferPixelFormatTypeKey : @(kCVPixelFormatType_32BGRA),
      (id)kCVPixelBufferWidthKey : @(OUT_W),
      (id)kCVPixelBufferHeightKey : @(OUT_H),
      (id)kCVPixelBufferIOSurfacePropertiesKey : @{},
    };
    if (CVPixelBufferPoolCreate(NULL, NULL, (__bridge CFDictionaryRef)attributes, &gPool) != kCVReturnSuccess) { me_sink_close(); return 5; }
    return 0;
  }
}

bool me_sink_alive(void) {
  @autoreleasepool { return gDevice && find_device() == gDevice; }
}

int me_sink_send(const uint8_t *bgra, size_t width, size_t height) {
  @autoreleasepool {
    if (!gQueue) return 1;
    if (CMSimpleQueueGetCount(gQueue) >= CMSimpleQueueGetCapacity(gQueue)) return 0;  // ninguém lendo: descarta
    CVPixelBufferRef pixels = NULL;
    if (CVPixelBufferPoolCreatePixelBuffer(NULL, gPool, &pixels) != kCVReturnSuccess) return 2;
    CVPixelBufferLockBaseAddress(pixels, 0);
    vImage_Buffer from = {(void *)bgra, height, width, width * 4};
    vImage_Buffer to = {CVPixelBufferGetBaseAddress(pixels), OUT_H, OUT_W, CVPixelBufferGetBytesPerRow(pixels)};
    vImage_Error scaled = vImageScale_ARGB8888(&from, &to, NULL, kvImageNoFlags);
    CVPixelBufferUnlockBaseAddress(pixels, 0);

    CMSampleBufferRef sample = NULL;
    CMVideoFormatDescriptionRef format = NULL;
    OSStatus status = scaled == kvImageNoError ? CMVideoFormatDescriptionCreateForImageBuffer(NULL, pixels, &format) : -1;
    if (status == noErr) {
      CMSampleTimingInfo timing = {CMTimeMake(1, 30), CMClockGetTime(CMClockGetHostTimeClock()), kCMTimeInvalid};
      status = CMSampleBufferCreateReadyWithImageBuffer(NULL, pixels, format, &timing, &sample);
    }
    // A fila fica dona do quadro; quem lê do outro lado o libera.
    if (status == noErr) {
      status = CMSimpleQueueEnqueue(gQueue, sample);
      if (status != noErr) CFRelease(sample);
    }
    if (format) CFRelease(format);
    CVPixelBufferRelease(pixels);
    return (int)status;
  }
}
