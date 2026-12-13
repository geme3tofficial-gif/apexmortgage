const announcements = [
  "Surecrest Bank brings secure, straightforward banking to every step of your financial journey.",
  "Everyday and international banking, straightforward digital tools, and clear guidance when you need it.",
  "Product availability and eligibility vary. Information is general and is not financial, legal, tax, or investment advice.",
  "Never share your password or one-time passcodes. Contact us through official channels if you suspect suspicious activity.",
];

function AnnouncementItems() {
  return (
    <>
      {announcements.map((announcement) => (
        <span className="info-strip-item" key={announcement}>
          {announcement}
          {announcement !== announcements[announcements.length - 1] && (
            <span aria-hidden="true" className="info-strip-separator">✦</span>
          )}
        </span>
      ))}
    </>
  );
}

export default function InfoTicker() {
  return (
    <div
      aria-label="Surecrest Bank banking information and reminders"
      className="info-strip"
      role="region"
      tabIndex={0}
    >
      <div className="page-width">
        <div className="info-strip-inner">
          <span aria-hidden="true" className="info-icon">i</span>
          <div className="info-strip-window">
            <div className="info-strip-track">
              <div className="info-strip-group">
                <AnnouncementItems />
              </div>
              <div aria-hidden="true" className="info-strip-group">
                <AnnouncementItems />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
