import "server-only";
export function intakeToken() {
  const token = process.env.ARWATER_INTAKE_TOKEN;
  return token && /^[a-f0-9]{64}$/.test(token) ? token : null;
}
