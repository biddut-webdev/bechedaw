import type { ErrorRequestHandler, RequestHandler } from "express";

export const notFoundHandler: RequestHandler = (_request, response) => {
  response.status(404).json({ error: "Not found" });
};

export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  _request,
  response,
  next,
) => {
  void next;
  console.error("Unhandled API error", error instanceof Error ? error.name : "Unknown error");
  response.status(500).json({ error: "Internal server error" });
};
