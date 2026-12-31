#!/bin/sh
set -eu
umask 077
# The non-root proxy owns /tls. The application can only write to the
# staging volume. Never execute data from that volume as configuration.
apply() {
  id="$(cat /shared/request 2>/dev/null || true)"
  if [ "$id" = default ]; then
    if [ "$(cat /tmp/applied 2>/dev/null || true)" = default ]; then return 0; fi
    if nginx -t -q -c /etc/nginx/nginx.conf; then
      cp /etc/nginx/nginx.conf /tmp/live.conf
      if [ -s /tmp/nginx.pid ]; then nginx -c /tmp/live.conf -s reload; fi
      echo default > /tmp/applied
      rm -f /tmp/current/site.key /tmp/current/site.crt
    fi
    return 0
  fi
  case "$id" in ''|*[!a-f0-9]*) return 0;; esac
  [ "${#id}" -eq 32 ] || return 0
  [ -s "/shared/$id/site.crt" ] && [ -s "/shared/$id/site.key" ] || return 0
  if [ "$(cat /tmp/applied 2>/dev/null || true)" = "$id" ]; then return 0; fi
  mkdir -p /tmp/current
  cp "/shared/$id/site.crt" /tmp/current/site.crt
  cp "/shared/$id/site.key" /tmp/current/site.key
  sed 's|/tls/site\.|/tmp/current/site.|g' /etc/nginx/nginx.conf > /tmp/candidate.conf
  if nginx -t -q -c /tmp/candidate.conf; then
    mv /tmp/candidate.conf /tmp/live.conf
    if [ -s /tmp/nginx.pid ]; then nginx -c /tmp/live.conf -s reload; fi
    echo "$id" > /tmp/applied
  fi
}
cp /etc/nginx/nginx.conf /tmp/live.conf
apply
(while sleep 3; do apply; done) &
exec nginx -c /tmp/live.conf -g 'daemon off;'
