FROM nginx:1.28-alpine@sha256:a8b39bd9cf0f83869a2162827a0caf6137ddf759d50a171451b335cecc87d236
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY src/app/index.html /usr/share/nginx/templates/html/index.html
COPY src/api-docs.html /usr/share/nginx/templates/html/api-docs.html
COPY src/llms.txt /usr/share/nginx/templates/html/llms.txt
COPY src/app/ /usr/share/nginx/html/app/
COPY src/og-image.png /usr/share/nginx/html/og-image.png
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh
EXPOSE 80
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
