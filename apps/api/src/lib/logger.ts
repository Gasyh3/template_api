import { env } from "../config/env.js";

// Logger structure maison, sans nouvelle dependance : une ligne JSON par
// evenement en production (consommable par `docker compose logs` / un futur
// agregateur), un format lisible en dev. Suffisant pour le besoin actuel
// (pas de multi-transport, pas de sampling) ; a remplacer par une lib
// (ex. pino) uniquement si un besoin concret l'impose plus tard.
type LogLevel = "debug" | "info" | "warn" | "error";

type LogFields = Record<string, unknown>;

function write(level: LogLevel, message: string, fields?: LogFields): void {
  const entry = {
    level,
    message,
    time: new Date().toISOString(),
    ...fields,
  };

  const line = env.NODE_ENV === "production" ? JSON.stringify(entry) : formatPretty(entry);
  const target = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
  target(line);
}

function formatPretty(entry: Record<string, unknown>): string {
  const { level, message, time, ...rest } = entry;
  const extra = Object.keys(rest).length > 0 ? ` ${JSON.stringify(rest)}` : "";
  return `[${String(time)}] ${String(level).toUpperCase()} ${String(message)}${extra}`;
}

export const logger = {
  debug(message: string, fields?: LogFields): void {
    if (env.NODE_ENV !== "production") write("debug", message, fields);
  },
  info(message: string, fields?: LogFields): void {
    write("info", message, fields);
  },
  warn(message: string, fields?: LogFields): void {
    write("warn", message, fields);
  },
  error(message: string, fields?: LogFields): void {
    write("error", message, fields);
  },
};
