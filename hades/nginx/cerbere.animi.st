server {
    listen 80;
    listen [::]:80;
    server_name cerbere.animi.st;

    access_log /var/log/nginx/cerbere.animi.st.access.log main_ext;
    error_log /var/log/nginx/cerbere.animi.st.error.log warn;

    auth_basic "Cerbère";
    auth_basic_user_file /etc/nginx/cerbere.htpasswd;

    location / {
        proxy_pass http://127.0.0.1:3100;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
