export default function RelayWordmark() {
  return (
    <picture>
      <source
        media="(prefers-color-scheme: dark)"
        srcSet="/relay-wordmark-dark.webp"
      />
      <img src="/relay-wordmark.webp" alt="Relay" width={580} height={160} />
    </picture>
  )
}
