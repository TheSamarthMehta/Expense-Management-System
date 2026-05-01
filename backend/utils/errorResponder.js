/**
 * Logs full technical error details for developers (Node terminal).
 * Sends only safe, user-facing messages in HTTP JSON bodies.
 */

const GENERIC_500 =
  "Something went wrong on our end. Please try again in a moment.";

/**
 * @param {unknown} err
 * @param {import("express").Request | undefined} req
 * @param {Record<string, unknown>} [extra]
 */
function logDeveloperError(err, req, extra = {}) {
  const base = {
    time: new Date().toISOString(),
    method: req?.method,
    path: req?.originalUrl,
    ...extra,
  };
  if (req?.userId) base.userId = String(req.userId);

  const e = err instanceof Error ? err : new Error(String(err));
  console.error("[Developer]", base);
  console.error("[Developer] name:", e.name, "| message:", e.message);
  const any = /** @type {{ code?: unknown; statusCode?: unknown; errorCode?: unknown }} */ (err);
  if (any?.code !== undefined) console.error("[Developer] code:", any.code);
  if (any?.statusCode !== undefined) console.error("[Developer] statusCode:", any.statusCode);
  if (any?.errorCode !== undefined) console.error("[Developer] errorCode:", any.errorCode);
  if (e.stack) console.error(e.stack);
  else console.error(err);
}

/**
 * @param {unknown} err
 */
function resolveHttpStatus(err) {
  const e = /** @type {{ status?: number; statusCode?: number; name?: string; code?: number }} */ (err);
  if (typeof e?.status === "number" && e.status >= 400 && e.status < 600) return e.status;
  const sc = e?.statusCode;
  if (typeof sc === "number" && sc >= 400 && sc < 600) return sc;
  if (e?.name === "CastError") return 400;
  if (e?.name === "ValidationError") return 400;
  if (e?.code === 11000) return 409;
  return 500;
}

/**
 * @param {unknown} err
 * @param {number} status
 */
function resolvePublicMessage(err, status) {
  if (status >= 500) return GENERIC_500;

  const e = /** @type {Error & { statusCode?: number; status?: number; type?: string; name?: string; code?: number; errors?: Record<string, { message: string }> }} */ (
    err instanceof Error ? err : new Error(String(err))
  );

  if (e.type === "entity.parse.failed") {
    return "We could not read the data sent from your device. Please refresh and try again.";
  }

  if (typeof e.statusCode === "number" && e.statusCode < 500 && e.message?.trim()) {
    return e.message.trim();
  }

  if (e.name === "CastError") {
    return "That item could not be found or the ID is not valid.";
  }
  if (e.name === "ValidationError" && e.errors) {
    const first = Object.values(e.errors)[0];
    if (first?.message) {
      return String(first.message).replace(/^Path `[^`]+` /, "");
    }
    return "Some of the information is not valid. Please check your entries.";
  }
  if (e.code === 11000) {
    return "This record already exists or conflicts with another.";
  }

  return GENERIC_500;
}

/**
 * @param {import("express").Response} res
 * @param {import("express").Request} req
 * @param {unknown} err
 */
function respondHttpError(res, req, err) {
  logDeveloperError(err, req);
  const status = resolveHttpStatus(err);
  const message = resolvePublicMessage(err, status);
  const body = /** @type {{ message: string; errorCode?: string }} */ ({ message });
  const e = /** @type {{ errorCode?: string }} */ (err);
  if (status >= 400 && status < 500 && e.errorCode) {
    body.errorCode = e.errorCode;
  }
  return res.status(status).json(body);
}

module.exports = { respondHttpError, logDeveloperError, GENERIC_500 };
