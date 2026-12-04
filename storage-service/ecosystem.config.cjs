// pm2 start ecosystem.config.cjs   (run as the `storage` user, from this folder)
module.exports = {
  apps: [
    {
      name: "crm-storage",
      script: "src/server.js",
      cwd: __dirname,
      node_args: "--env-file=.env",
      instances: 1,
      max_memory_restart: "300M",
      time: true,
    },
  ],
};
