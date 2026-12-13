"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import UiIcon from "./ui-icon";

type MenuItem = {
  href: string;
  label: string;
};

export default function MobileMenu({ items }: { items: MenuItem[] }) {
  const [isOpen, setIsOpen] = useState(false);
  const pathname = usePathname();
  const menuRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusFrame = window.requestAnimationFrame(() => {
      menuRef.current?.querySelector<HTMLAnchorElement>("a")?.focus();
    });

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
        toggleRef.current?.focus();
        return;
      }

      if (event.key !== "Tab") return;
      const links = menuRef.current?.querySelectorAll<HTMLAnchorElement>("a");
      if (!links?.length) return;

      const firstLink = links[0];
      const lastLink = links[links.length - 1];
      if (event.shiftKey && document.activeElement === firstLink) {
        event.preventDefault();
        lastLink.focus();
      } else if (!event.shiftKey && document.activeElement === lastLink) {
        event.preventDefault();
        firstLink.focus();
      }
    }

    function handleResize() {
      if (window.innerWidth > 820) setIsOpen(false);
    }

    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleResize);

    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleResize);
    };
  }, [isOpen]);

  return (
    <>
      <div className="mobile-menu">
        <button
          aria-controls="mobile-navigation"
          aria-expanded={isOpen}
          aria-label={isOpen ? "Close navigation menu" : "Open navigation menu"}
          className="mobile-menu-toggle"
          onClick={() => setIsOpen((open) => !open)}
          ref={toggleRef}
          type="button"
        >
          <span aria-hidden="true" className="mobile-menu-icon">
            <span />
            <span />
            <span />
          </span>
        </button>
        <nav
          aria-label="Mobile navigation"
          className="mobile-menu-panel"
          hidden={!isOpen}
          id="mobile-navigation"
          ref={menuRef}
        >
          {items.map((item) => (
            <Link
              aria-current={pathname === item.href ? "page" : undefined}
              href={item.href}
              key={item.href}
              onClick={() => setIsOpen(false)}
            >
              {item.label}
            </Link>
          ))}
          <div className="mobile-menu-actions">
            <Link
              aria-current={pathname === "/about" ? "page" : undefined}
              className="mobile-menu-about"
              href="/about"
              onClick={() => setIsOpen(false)}
            >
              About
            </Link>
            <Link
              aria-current={pathname === "/contactus" ? "page" : undefined}
              className="mobile-menu-action-link mobile-menu-contact"
              href="/contactus"
              onClick={() => setIsOpen(false)}
            >
              <UiIcon name="support" size={15} />
              Contact us
            </Link>
            <Link
              aria-current={pathname === "/login" ? "page" : undefined}
              className="mobile-menu-action-link mobile-menu-login"
              href="/login"
              onClick={() => setIsOpen(false)}
            >
              <UiIcon name="lock" size={14} />
              Log in
            </Link>
            <Link
              aria-current={pathname === "/register" ? "page" : undefined}
              className="mobile-menu-register"
              href="/register"
              onClick={() => setIsOpen(false)}
            >
              Register
            </Link>
          </div>
        </nav>
      </div>
      {isOpen && (
        <button
          aria-label="Dismiss menu backdrop"
          className="mobile-menu-backdrop"
          onClick={() => {
            setIsOpen(false);
            toggleRef.current?.focus();
          }}
          tabIndex={-1}
          type="button"
        />
      )}
    </>
  );
}
