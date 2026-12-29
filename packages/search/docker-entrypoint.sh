#!/bin/sh
set -eu

if [ -z "${SITE_ORIGIN:-}" ]; then
  echo "SITE_ORIGIN_MISSING: SITE_ORIGIN environment variable must be set (for example https://example.com)" >&2
  exit 1
fi

case "${SITE_ORIGIN}" in
  http://*|https://*) ;;
  *)
    echo "SITE_ORIGIN_INVALID: SITE_ORIGIN must start with http:// or https://, got '${SITE_ORIGIN}'" >&2
    exit 1
    ;;
esac

case "${SITE_ORIGIN}" in
  */|*[[:space:]]*|*\"*|*\'*|*\<*|*\>*)
    echo "SITE_ORIGIN_INVALID: SITE_ORIGIN must be an origin without trailing slash, spaces, or HTML characters, got '${SITE_ORIGIN}'" >&2
    exit 1
    ;;
esac

rest="${SITE_ORIGIN#*://}"
case "${rest}" in
  ""|*/*)
    echo "SITE_ORIGIN_INVALID: SITE_ORIGIN must be scheme://host[:port] with no path, got '${SITE_ORIGIN}'" >&2
    exit 1
    ;;
esac

export SITE_ORIGIN
TEMPLATE_DIR="${TEMPLATE_DIR:-/usr/share/nginx/templates/html}"
HTML_DIR="${HTML_DIR:-/usr/share/nginx/html}"
NGINX_TEMPLATE="${NGINX_TEMPLATE:-/etc/nginx/templates/default.conf.template}"
NGINX_CONF="${NGINX_CONF:-/etc/nginx/conf.d/default.conf}"

for tmpl in index.html api-docs.html llms.txt; do
  awk -v origin="${SITE_ORIGIN}" '{ gsub(/\$\{SITE_ORIGIN\}/, origin); print }' \
    "${TEMPLATE_DIR}/${tmpl}" > "${HTML_DIR}/${tmpl}"
done
cp "${NGINX_TEMPLATE}" "${NGINX_CONF}"

if [ -n "${REDIRECT_HOSTS:-}" ]; then
  case "${REDIRECT_HOSTS}" in
    *";"*|*"{"*|*"}"*|*\"*|*\'*)
      echo "REDIRECT_HOSTS_INVALID: REDIRECT_HOSTS contains invalid characters" >&2
      exit 1
      ;;
  esac
  cat >> "${NGINX_CONF}" <<EOF

server {
    listen 80;
    server_name ${REDIRECT_HOSTS};
    return 301 ${SITE_ORIGIN}\$request_uri;
}
EOF
fi

if [ "${ENTRYPOINT_RENDER_ONLY:-0}" = "1" ]; then
  exit 0
fi

exec nginx -g "daemon off;"
