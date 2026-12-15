/** Logger sederhana: satu baris per permintaan, tanpa query string (token/password tidak pernah tercetak). */
export function createLogger({ silent = false } = {}) {
  const out = (level, msg) => {
    if (!silent) console[level === 'error' ? 'error' : 'log'](`${new Date().toISOString()} ${level.toUpperCase()} ${msg}`);
  };
  return {
    info: (m) => out('info', m),
    error: (err) => out('error', err?.stack || String(err)),
  };
}

export function requestLogger(logger) {
  return (req, res, next) => {
    const start = process.hrtime.bigint();
    req.log = logger;
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      const path = req.originalUrl.split('?')[0];
      logger.info(`${req.method} ${path} ${res.statusCode} ${ms.toFixed(0)}ms user=${req.user?.id ?? '-'}`);
    });
    next();
  };
}
