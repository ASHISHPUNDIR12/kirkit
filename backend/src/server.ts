import { app } from "./app.js";
import { checkDatabaseConnection, prisma } from "./services/database.js";
import { startPeriodicCleanup } from "./services/cleanup.js";
import { env } from "./utils/env.js";
import { logger } from "./utils/logger.js";
import { startupErrorMessage } from "./utils/startupError.js";

async function startServer() {
  await checkDatabaseConnection();
  logger.info("db.connected");
  const stopCleanup = startPeriodicCleanup();

  const server = app.listen(env.port, "0.0.0.0");
  server.requestTimeout = 30000;
  server.headersTimeout = 15000;
  server.keepAliveTimeout = 5000;
  server.on("listening", () =>
    logger.info("server.listening", { port: env.port }),
  );
  let stopping = false;
  const shutdown = (exitCode = 0) => {
    if (stopping) return;
    stopping = true;
    app.locals.shuttingDown = true;
    stopCleanup();
    logger.info("server.shutting_down");
    const deadline = setTimeout(() => {
      logger.error("server.shutdown_timeout");
      server.closeAllConnections();
      process.exit(1);
    }, env.shutdownTimeoutMs);
    deadline.unref();
    server.close(() => {
      void prisma.$disconnect().then(
        () => {
          clearTimeout(deadline);
          process.exit(exitCode);
        },
        () => {
          logger.error("db.disconnect_failed");
          process.exit(1);
        },
      );
    });
  };
  server.on("error", (error) => {
    logger.error("server.error", { message: startupErrorMessage(error) });
    shutdown(1);
  });
  process.once("SIGINT", () => shutdown());
  process.once("SIGTERM", () => shutdown());
}

startServer().catch((error) => {
  logger.error("server.startup_failed", { message: startupErrorMessage(error) });
  const deadline = setTimeout(() => process.exit(1), env.shutdownTimeoutMs);
  deadline.unref();
  void prisma.$disconnect().then(() => process.exit(1), () => process.exit(1));
});
