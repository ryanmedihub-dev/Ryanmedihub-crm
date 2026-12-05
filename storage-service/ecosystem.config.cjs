// pm2 start ecosystem.config.cjs   (run as the `storage` user, from this folder)
// Runs plain `node` (interpreter: "none") instead of pm2's ProcessContainer wrapper:
// under the wrapper process.argv[1] is pm2's file, so server.js's
// `import.meta.url === argv[1]` main-check fails and app.listen() never runs.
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
