import { Component } from "react";
import type { ReactNode } from "react";

interface Props {
  children: ReactNode;
  /** What to show once something inside has failed. */
  fallback?: ReactNode;
  onError?: (error: unknown) => void;
}

/** Keeps an error in one part of the page from taking the rest of it down. */
export class Boundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    this.props.onError?.(error);
  }

  render() {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children;
  }
}
