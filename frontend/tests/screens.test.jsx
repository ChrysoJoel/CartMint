import React from "react";
import { afterEach, it, expect, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { MemoryRouter } from "react-router-dom";
import { Account, Inventory, OrderHistory } from "../src/screens";

afterEach(cleanup);
it("switches to registration with password validation", () => {
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <Account onUser={vi.fn()} demo={vi.fn()} />
  </MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: /New here/ }));
  expect(screen.getByLabelText("Password")).toHaveAttribute("minlength", "10");
  expect(screen.getByRole("button", { name: "Create account" })).toBeEnabled();
});

it("keeps unauthenticated history behind sign-in", () => {
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <OrderHistory user={null} />
  </MemoryRouter>);
  expect(screen.getByRole("link")).toHaveAttribute("href", "/account");
});

it("hides inventory controls from customers", () => {
  render(<Inventory user={{role: "CUSTOMER"}} products={[]} />);
  expect(screen.getByText("Administrator access required.")).toBeVisible();
  expect(screen.queryByRole("button")).toBeNull();
});
