import { BackArrowIcon } from "./icons/BackArrowIcon";

type BackButtonProps = {
  href: string;
  label: string;
};

// Rendered as static HTML on most pages, so its sound comes from cuelume's
// delegated bindings rather than an onClick that would never be hydrated.
export function BackButton(props: BackButtonProps) {
  const { href, label } = props;

  return (
    <a
      href={href}
      data-cuelume-toggle="page"
      className="inline-flex items-center gap-1.5 text-sm text-zinc-500 transition-colors hover:text-black"
    >
      <BackArrowIcon />
      {label}
    </a>
  );
}
