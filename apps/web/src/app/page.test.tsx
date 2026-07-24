import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HomePage from "./page";

describe("HomePage", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url.endsWith("/health")) {
          return Promise.resolve({ ok: true } as Response);
        }
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ data: [], meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 } }),
        } as unknown as Response);
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("affiche le titre et le statut de l'API une fois connectee", async () => {
    render(<HomePage />);

    expect(screen.getByText(/Template DevOps/i)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/connectee/i)).toBeInTheDocument());
  });
});
