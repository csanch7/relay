export default function SupportPage() {
  return (
    <main className="page shell information-page">
      <header className="page-heading">
        <h1>Support</h1>
        <p>Get help with your Relay account or webhook deliveries.</p>
      </header>

      <section className="panel page-section information-section">
        <h2>Email Relay</h2>
        <p>
          For account issues, delivery problems, or privacy requests, email{' '}
          <a href="mailto:chris.sanchez0505@gmail.com">
            chris.sanchez0505@gmail.com
          </a>
          .
        </p>
        <p>
          For a delivery issue, include the delivery ID and what happened. Keep
          passwords, API keys, signing secrets, and private payloads out of your
          message.
        </p>
      </section>
    </main>
  )
}
