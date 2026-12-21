import { Link } from "@tanstack/react-router";

export function Brand({ inverse = false }: { inverse?: boolean }) {
  return (
    <Link className={`brand ${inverse ? "inverse" : ""}`} to="/" aria-label="SmartRecruit home">
      <span className="brand-mark" aria-hidden="true"><i /><i /></span>
      <span>SmartRecruit</span>
    </Link>
  );
}
