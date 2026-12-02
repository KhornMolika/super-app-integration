# The web Super App at app.fintechcenterfsa.com/preview/.
#
# Holds no app files: nginx passes /preview/* to the backend (/superapp-web),
# which serves the newest build Jenkins superapp-sandbox-build published to
# Nexus. The Backoffice device preview (/superapp-sandbox/) shows that same
# build, so both update together about a minute after each Jenkins build,
# without rebuilding this image.
#
# SUPERAPP_WEB_UPSTREAM: the backend Service inside the cluster.
FROM nginx:1.27-alpine
ENV SUPERAPP_WEB_UPSTREAM=http://super-app-backend-svc:3000
# The nginx image fills ${SUPERAPP_WEB_UPSTREAM} in at start-up
COPY docker/nginx.conf.template /etc/nginx/templates/default.conf.template
EXPOSE 8080
