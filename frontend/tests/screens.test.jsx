import React from "react";
import { afterEach, it, expect, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { MemoryRouter } from "react-router-dom";
import { Account, Inventory, OrderHistory } from "../src/screens";

afterEach(cleanup);
it("switches to registration with password validation", () => {
  render(
    <MemoryRouter
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <Account onUser={vi.fn()} demo={vi.fn()} />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: /New here/ }));
  expect(screen.getByLabelText("Password")).toHaveAttribute("minlength", "10");
  expect(screen.getByRole("button", { name: "Create account" })).toBeEnabled();
});

it("keeps unauthenticated history behind sign-in", () => {
  render(
    <MemoryRouter
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <OrderHistory user={null} />
    </MemoryRouter>,
  );
  expect(screen.getByRole("link")).toHaveAttribute("href", "/account");
});

it("hides inventory controls from customers", () => {
  render(<Inventory user={{ role: "CUSTOMER" }} products={[]} />);
  expect(screen.getByText("Administrator access required.")).toBeVisible();
  expect(screen.queryByRole("button")).toBeNull();
});

import { Gallery } from "../src/inventory";
it("selects, reorders and removes a primary image", () => {
  const change = vi.fn();
  render(<Gallery items={["one", "two"]} primary="one" onChange={change} />);
  fireEvent.click(screen.getByText("Set primary"));
  expect(change).toHaveBeenLastCalledWith(["one", "two"], "two");
  fireEvent.click(screen.getAllByLabelText("Move later")[0]);
  expect(change).toHaveBeenLastCalledWith(["two", "one"], "one");
  fireEvent.click(screen.getAllByText("Remove")[0]);
  expect(change).toHaveBeenLastCalledWith(["two"], "two");
});
it("offers configurable data types without predefined categories", async () => {
  const { api } = await import("../src/store");
  const get = vi.spyOn(api, "get").mockResolvedValue({ data: [] });
  render(<Inventory user={{ role: "ADMIN" }} refresh={vi.fn()} />);
  fireEvent.click(screen.getByText("Categories"));
  fireEvent.click(screen.getByText("Add attribute"));
  fireEvent.change(screen.getByRole("combobox", { name: "Type" }), {
    target: { value: "select" },
  });
  expect(screen.getByLabelText("Choices (comma separated)")).toBeRequired();
  expect(screen.getByLabelText("Parent category").options.length).toBe(1);
  await screen.findByText("Add attribute");
  get.mockRestore();
});
