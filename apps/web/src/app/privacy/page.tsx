/**
 * Privacy Policy page — CCPA + PIPEDA compliant.
 *
 * Static server component describing user data rights, retention policy,
 * and contact information.
 */
export default function PrivacyPolicyPage() {
  return (
    <main style={{ maxWidth: "800px", margin: "0 auto", padding: "2rem" }}>
      <h1>Privacy Policy</h1>
      <p>
        <em>Last updated: April 8, 2026</em>
      </p>

      <section style={{ marginTop: "2rem" }}>
        <h2>1. Who We Are</h2>
        <p>
          InkStudio AI (&quot;InkStudio&quot;, &quot;we&quot;, &quot;our&quot;,
          or &quot;us&quot;) provides an AI-powered tattoo visualization
          platform. We are committed to protecting your personal information and
          your right to privacy.
        </p>
        <p>
          For privacy enquiries, contact us at:{" "}
          <a href="mailto:privacy@inkstudio.ai">privacy@inkstudio.ai</a>
        </p>
      </section>

      <section style={{ marginTop: "2rem" }}>
        <h2>2. What Data We Collect</h2>
        <ul>
          <li>
            <strong>Account information:</strong> Email address and authentication
            details.
          </li>
          <li>
            <strong>Photos:</strong> Images you upload for tattoo visualization.
            We collect explicit consent before storing photos.
          </li>
          <li>
            <strong>Generations:</strong> AI-generated tattoo preview images and
            associated prompts and style selections.
          </li>
          <li>
            <strong>Billing information:</strong> Subscription tier and payment
            status (payment card details are processed by Stripe and never stored
            by InkStudio).
          </li>
          <li>
            <strong>Usage events:</strong> Anonymous usage metrics to improve the
            service.
          </li>
          <li>
            <strong>Consent records:</strong> Timestamps and consent type for
            each consent you have given.
          </li>
        </ul>
      </section>

      <section style={{ marginTop: "2rem" }}>
        <h2>3. How We Use Your Data</h2>
        <ul>
          <li>To provide and improve the tattoo visualization service.</li>
          <li>To manage your subscription and billing.</li>
          <li>To comply with legal obligations.</li>
          <li>
            We do <strong>not</strong> sell your personal data to third parties.
          </li>
          <li>
            We do <strong>not</strong> use your photos to train AI models without
            explicit separate consent.
          </li>
        </ul>
      </section>

      <section style={{ marginTop: "2rem" }}>
        <h2>4. Data Retention</h2>
        <p>
          We retain your data for as long as your account is active. Upon
          account deletion:
        </p>
        <ul>
          <li>Your photos are deleted immediately from our storage.</li>
          <li>
            Your AI generations are soft-deleted and permanently purged within 30
            days.
          </li>
          <li>
            Billing records may be retained for up to 7 years to comply with
            financial regulations.
          </li>
          <li>
            Consent records are retained for 5 years to demonstrate compliance.
          </li>
        </ul>
      </section>

      <section style={{ marginTop: "2rem" }}>
        <h2>5. CCPA Rights (California Residents)</h2>
        <p>
          Under the California Consumer Privacy Act (CCPA), California residents
          have the following rights:
        </p>
        <ul>
          <li>
            <strong>Right to Know:</strong> You may request information about the
            categories and specific pieces of personal information we collect,
            use, disclose, or sell.
          </li>
          <li>
            <strong>Right to Delete:</strong> You may request deletion of your
            personal information.
          </li>
          <li>
            <strong>Right to Opt-Out:</strong> We do not sell personal
            information. You may opt out of any future data sharing.
          </li>
          <li>
            <strong>Right to Non-Discrimination:</strong> We will not discriminate
            against you for exercising your CCPA rights.
          </li>
          <li>
            <strong>Right to Data Portability:</strong> You may request a copy of
            your personal information in a portable format.
          </li>
        </ul>
        <p>
          To exercise these rights, visit your{" "}
          <a href="/settings">account settings</a> or email{" "}
          <a href="mailto:privacy@inkstudio.ai">privacy@inkstudio.ai</a>.
        </p>
      </section>

      <section style={{ marginTop: "2rem" }}>
        <h2>6. PIPEDA Rights (Canadian Residents)</h2>
        <p>
          Under Canada&apos;s Personal Information Protection and Electronic
          Documents Act (PIPEDA), Canadian residents have the following rights:
        </p>
        <ul>
          <li>
            <strong>Right to Access:</strong> You may request access to your
            personal information held by InkStudio.
          </li>
          <li>
            <strong>Right to Correction:</strong> You may request correction of
            inaccurate personal information.
          </li>
          <li>
            <strong>Right to Withdraw Consent:</strong> You may withdraw consent
            for collection, use, or disclosure of your personal information,
            subject to legal restrictions.
          </li>
          <li>
            <strong>Right to Know Purpose:</strong> We will identify the purposes
            for which personal information is collected at or before the time of
            collection.
          </li>
        </ul>
        <p>
          InkStudio&apos;s Privacy Officer can be reached at{" "}
          <a href="mailto:privacy@inkstudio.ai">privacy@inkstudio.ai</a>.
        </p>
      </section>

      <section style={{ marginTop: "2rem" }}>
        <h2>7. Security</h2>
        <p>
          We implement industry-standard security measures including encryption
          in transit (TLS), encrypted storage, and access controls. No method of
          transmission over the internet is 100% secure; however, we strive to
          use commercially acceptable means to protect your personal information.
        </p>
      </section>

      <section style={{ marginTop: "2rem" }}>
        <h2>8. Third-Party Services</h2>
        <ul>
          <li>
            <strong>Stripe:</strong> Payment processing. See{" "}
            <a
              href="https://stripe.com/privacy"
              target="_blank"
              rel="noopener noreferrer"
            >
              Stripe&apos;s Privacy Policy
            </a>
            .
          </li>
          <li>
            <strong>Supabase:</strong> Database and authentication hosting.
          </li>
          <li>
            <strong>Cloudflare R2:</strong> Object storage for photos and
            generated images.
          </li>
          <li>
            <strong>Replicate:</strong> AI inference provider. Images sent to
            Replicate for processing are subject to their data handling policy.
          </li>
        </ul>
      </section>

      <section style={{ marginTop: "2rem" }}>
        <h2>9. Changes to This Policy</h2>
        <p>
          We may update this Privacy Policy from time to time. We will notify you
          of significant changes by email or via an in-app notice. Your continued
          use of InkStudio after such changes constitutes acceptance of the
          updated policy.
        </p>
      </section>

      <section style={{ marginTop: "2rem" }}>
        <h2>10. Contact</h2>
        <p>
          For any privacy-related questions, requests, or complaints, contact our
          Privacy Officer at:{" "}
          <a href="mailto:privacy@inkstudio.ai">privacy@inkstudio.ai</a>
        </p>
      </section>
    </main>
  );
}
