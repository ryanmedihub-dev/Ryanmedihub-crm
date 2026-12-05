// pm2 start ecosystem.config.cjs   (run as the `storage` user, from this folder)
// Matches the live server: pm2 runs `node --env-file=.env src/server.js` directly.
module.exports = {
  apps: [
    {
      name: "crm-storage",
      script: "node",
      args: "--env-file=.env src/server.js",
      interpreter: "none",
      exec_mode: "fork",
      instances: 1,
      cwd: __dirname,
      max_memory_restart: "300M",
      time: true,
    },
  ],
};
