/** PM2: reinício automático em caso de crash. Uso: pm2 start ecosystem.config.cjs */
module.exports = {
  apps: [
    {
      name: 'closecrab',
      script: 'dist/main.js',
      cwd: __dirname,
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '500M',
      env: { NODE_ENV: 'production' },
    },
  ],
};
