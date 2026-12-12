#!/usr/bin/env bash
# Instala (ou remove, com --remover) o timer semanal do systemd que roda scripts/scholar.sh.
# Segunda-feira às 9h; se o PC estiver desligado nessa hora, roda assim que ligar (Persistent).
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
U="$HOME/.config/systemd/user"

if [ "${1:-}" = "--remover" ]; then
  systemctl --user disable --now fz-scholar.timer 2>/dev/null || true
  rm -f "$U/fz-scholar.service" "$U/fz-scholar.timer"
  systemctl --user daemon-reload
  echo "Timer removido."; exit 0
fi

mkdir -p "$U"
cat > "$U/fz-scholar.service" <<EOF
[Unit]
Description=Site fzampirolli.github.io: citações do Google Scholar
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=$DIR/scripts/scholar.sh
EOF
cat > "$U/fz-scholar.timer" <<EOF
[Unit]
Description=Toda segunda: citações do Google Scholar no site

[Timer]
OnCalendar=Mon *-*-* 09:00
Persistent=true
RandomizedDelaySec=15min

[Install]
WantedBy=timers.target
EOF
systemctl --user daemon-reload
systemctl --user enable --now fz-scholar.timer
systemctl --user list-timers fz-scholar.timer --no-pager
