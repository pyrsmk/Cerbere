version 3

APP_DIR = "/opt/cerbere"

if File.exist?(".env")
  File.readlines(".env", chomp: true).each do |line|
    key, value = line.split("=", 2)
    ENV[key] ||= value if value
  end
end

def server
  ENV.fetch("CERBERE_HOST") { abort "Set CERBERE_HOST to the SSH address of the server (e.g. root@my-server), in .env or in the environment." }
end

# Runs the unit tests.
task :test do
  run "npm test"
end

# Sends the code to the server and restarts the service.
task :deploy do
  run "rsync -az --delete --relative src public deploy package.json package-lock.json #{server}:#{APP_DIR}/"
  run "ssh #{server} 'cd #{APP_DIR} && npm ci --omit=dev --no-audit --no-fund && systemctl restart cerbere'"
  run :status
end

# Wires the sites listed in SITES into Cerbère and serves the dashboard through Nginx.
task :nginx do
  run "ssh #{server} '#{APP_DIR}/deploy/install-nginx.sh'"
end

# Shows the state of the service on the server.
task :status do
  run "ssh #{server} 'systemctl status cerbere --no-pager --lines=5'"
end

# Follows the logs of the service on the server.
task :logs do
  run "ssh -t #{server} 'journalctl -u cerbere -n 100 -f'"
end
