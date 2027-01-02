FROM nginx:1.31-alpine@sha256:25a0ee122bb000ec1286aa01f6dd34c8e01fb1a2c730e723398c513093cdc2c8
ENV NGINX_ENVSUBST_FILTER="^(SITE_ORIGIN|REDIRECT_HOSTS)$"
ENV REDIRECT_HOSTS="invalid.invalid"
COPY --chmod=644 nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --chmod=644 src/app/index.html /usr/share/nginx/html/index.html
COPY --chmod=644 src/api-docs.html /usr/share/nginx/html/api-docs.html
COPY --chmod=644 src/privacy.html /usr/share/nginx/html/privacy.html
COPY --chmod=644 src/llms.txt /usr/share/nginx/html/llms.txt
COPY src/app/ /usr/share/nginx/html/app/
COPY --chmod=644 src/og-image.png /usr/share/nginx/html/og-image.png
COPY --chmod=644 src/icon.png /usr/share/nginx/html/icon.png
RUN chmod -R a+rX /usr/share/nginx/html
EXPOSE 80
