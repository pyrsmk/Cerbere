version 3

HOST = "root@hades"
APP_DIR = "/opt/cerbere"
SITES = %w[umatier.animi.st sdl.animi.st api.battler.animi.st]

# Lance les tests.
task :test do
  run "npm test"
end

# Déploie Cerbère sur hadès et redémarre le service.
task :deploy do
  run "rsync -az --delete --relative src public package.json package-lock.json #{HOST}:#{APP_DIR}/"
  run "ssh #{HOST} 'cd #{APP_DIR} && npm ci --omit=dev --no-audit --no-fund && systemctl restart cerbere'"
  run :status
end

# Installe la config Nginx de Cerbère sur hadès et branche les logs des sites suivis.
task :nginx do
  run "rsync -az hades/nginx/ #{HOST}:/tmp/cerbere-nginx/"
  run "ssh #{HOST} 'bash -s #{SITES.join(" ")}' < hades/install-nginx.sh"
end

# Affiche l'état du service sur hadès.
task :status do
  run "ssh #{HOST} 'systemctl status cerbere --no-pager --lines=5'"
end

# Suit les logs du service sur hadès.
task :logs do
  run "ssh -t #{HOST} 'journalctl -u cerbere -n 100 -f'"
end
