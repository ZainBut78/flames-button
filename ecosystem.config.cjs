// PM2 process file — used by deploy/remote-deploy.sh on the VPS.
// One process (fork mode): the rate limiter keeps its counters in memory,
// so they must not be split across several Node processes.
const APP_DIR = process.env.APP_DIR || '/var/www/flamesburton'

module.exports = {
  apps: [
    {
      name: 'flamesburton',
      cwd: `${APP_DIR}/current`,
      script: 'node_modules/next/dist/bin/next',
      args: 'start -p 3000 -H 127.0.0.1',
      exec_mode: 'fork',
      instances: 1,
      max_memory_restart: '900M',
      kill_timeout: 8000,
      env: { NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1' },
      time: true,
    },
  ],
}
