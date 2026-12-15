import { BUSINESS_DETAILS } from "@/lib/business";

export default function BusinessInformation() {
  return (
    <section className="business-information" aria-labelledby="business-information-heading">
      <h2 id="business-information-heading">Business Information</h2>
      <dl className="business-information-list">
        <div>
          <dt>Business name</dt>
          <dd>{BUSINESS_DETAILS.name}</dd>
        </div>
        <div>
          <dt>Registered proprietor</dt>
          <dd>{BUSINESS_DETAILS.proprietor}</dd>
        </div>
        <div>
          <dt>Business type</dt>
          <dd>{BUSINESS_DETAILS.businessType}</dd>
        </div>
        <div>
          <dt>Registered email</dt>
          <dd>
            <a href={`mailto:${BUSINESS_DETAILS.email}`}>{BUSINESS_DETAILS.email}</a>
          </dd>
        </div>
      </dl>
    </section>
  );
}
