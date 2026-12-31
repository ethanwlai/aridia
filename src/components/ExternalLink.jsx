import { isNative, openExternal } from '../lib/platform';

export default function ExternalLink({ href, children, ...rest }) {
  const onClick = (event) => {
    if (!isNative()) return;
    event.preventDefault();
    openExternal(href).catch(() => {});
  };
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" onClick={onClick} {...rest}>
      {children}
    </a>
  );
}
