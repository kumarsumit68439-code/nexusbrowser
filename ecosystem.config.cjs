module.exports = {
  apps: [
    {
      name: 'nexusbots-os',
      script: './server.js',
      cwd: '/data/data/com.termux/files/home/nexusbrowser',
      watch: false,
      autorestart: true,
      max_memory_restart: '450M',
      env: {
        NODE_ENV: 'production',
        PORT: 9222
      }
    }
  ]
};
