FROM nginx:alpine
# nginx fills in FORM_HANDLER_URL and FORM_SITE_KEY from the app's environment at start (SOP-12388).
COPY default.conf.template /etc/nginx/templates/default.conf.template
COPY . /usr/share/nginx/html
RUN rm -f /usr/share/nginx/html/default.conf.template /usr/share/nginx/html/Dockerfile
