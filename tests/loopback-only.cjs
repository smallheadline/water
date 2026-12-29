// Preload before Next or the read-only REST probe. Fail before DNS, including
// if a future build accidentally inlines a hosted origin.
const { Socket } = require("node:net");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
if (
  !/^http:\/\/127\.0\.0\.1:\d+$/.test(url) ||
  url !== process.env.ARWATER_TEST_ORIGIN
)
  throw Error("Expected a local mock");
const connect = Socket.prototype.connect;
Socket.prototype.connect = function (...args) {
  const options = Array.isArray(args[0]) ? args[0][0] : args[0];
  const host = typeof options === "object" ? options.host : args[1];
  if (host !== "127.0.0.1" && host !== "::1")
    throw Error("Non-loopback test connection blocked");
  return connect.apply(this, args);
};
