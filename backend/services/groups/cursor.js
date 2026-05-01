function encodeCursor(value) {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function decodeCursor(cursor) {
  if (!cursor) return null;
  try {
    const text = Buffer.from(cursor, "base64url").toString("utf8");
    return JSON.parse(text);
  } catch {
    return null;
  }
}

module.exports = {
  encodeCursor,
  decodeCursor,
};
