type NewspaperLoaderProps = {
  size?: "sm" | "md" | "lg";
  message?: string;
  fullScreen?: boolean;
  showMessage?: boolean;
  className?: string;
};

const ARTICLE_LINES = ["long", "medium", "short", "long", "medium"];

export default function NewspaperLoader({
  size = "md",
  message = "Preparing your daily edition...",
  fullScreen = false,
  showMessage = true,
  className = "",
}: NewspaperLoaderProps) {
  const classes = [
    "newspaper-loader",
    `newspaper-loader--${size}`,
    fullScreen ? "newspaper-loader--fullscreen" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      className={classes}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      aria-label={message}
    >
      <div className="newspaper-loader__visual" aria-hidden="true">
        <span className="newspaper-loader__shadow" />
        <article className="newspaper-loader__paper">
          <div className="newspaper-loader__edition">THE DAILY EDITION</div>
          <div className="newspaper-loader__masthead">Good Morning Indian</div>
          <div className="newspaper-loader__rule" />
          <div className="newspaper-loader__headline">
            <i className="newspaper-loader__line newspaper-loader__line--headline" />
            <i className="newspaper-loader__line newspaper-loader__line--headline newspaper-loader__line--short" />
          </div>
          <div className="newspaper-loader__feature">
            <div className="newspaper-loader__copy">
              <i className="newspaper-loader__line" />
              <i className="newspaper-loader__line newspaper-loader__line--short" />
              <i className="newspaper-loader__line" />
            </div>
            <span className="newspaper-loader__image" />
          </div>
          <div className="newspaper-loader__columns">
            {[0, 1].map((column) => (
              <div className="newspaper-loader__column" key={column}>
                {ARTICLE_LINES.map((line, index) => (
                  <i
                    className={`newspaper-loader__line newspaper-loader__line--${line}`}
                    key={index}
                  />
                ))}
              </div>
            ))}
          </div>
        </article>
        <span className="newspaper-loader__dots">
          <i />
          <i />
          <i />
        </span>
      </div>
      {showMessage && <span className="newspaper-loader__message">{message}</span>}
    </div>
  );
}
