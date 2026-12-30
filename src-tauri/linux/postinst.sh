#!/bin/sh
# Cria a câmera virtual agora e a cada início do sistema.
set -e
SHARE=/usr/share/meeting-effects
if grep -rqs '^options v4l2loopback' /etc/modprobe.d --exclude=meeting-effects.conf; then
  # Outro programa já configurou o módulo: usa a câmera dele em vez de mudar a configuração.
  echo "v4l2loopback já configurado; o Meeting Effects vai usar a câmera virtual existente."
else
  cp "$SHARE/modprobe.conf" /etc/modprobe.d/meeting-effects.conf
  cp "$SHARE/modules-load.conf" /etc/modules-load.d/meeting-effects.conf
fi
modprobe v4l2loopback || echo "Não consegui carregar o v4l2loopback agora. Reinicie o computador; com Secure Boot ligado, autorize a chave do módulo (MOK)."
exit 0
