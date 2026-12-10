import styles from "./dashboard.module.css";

type ListingSkeletonProps = {
  label: string;
  rows?: number;
  showBrandLoader?: boolean;
};

function BrandLoader() {
  return (
    <div aria-hidden="true" className={styles.brandLoader}>
      <div className={styles.brandLoaderContent}>
        <span className={styles.brandLoaderRing} />
        <span className={styles.brandLoaderWordmark}>
          {Array.from("APEXBANK", (letter, index) => (
            <span className={styles.brandLoaderLetter} key={`${letter}-${index}`}>
              {letter}
            </span>
          ))}
        </span>
      </div>
    </div>
  );
}

function SkeletonRows({ rows }: { rows: number }) {
  return (
    <div aria-hidden="true" className={styles.skeletonRows}>
      {Array.from({ length: rows }, (_, index) => (
        <div className={styles.skeletonRow} key={index}>
          <div className={styles.skeletonTextGroup}>
            <span className={`${styles.skeletonBlock} ${styles.skeletonWide}`} />
            <span className={`${styles.skeletonBlock} ${styles.skeletonMedium}`} />
          </div>
          <span className={`${styles.skeletonBlock} ${styles.skeletonMedium}`} />
          <span className={`${styles.skeletonBlock} ${styles.skeletonShort}`} />
        </div>
      ))}
    </div>
  );
}

export function ListingSkeleton({
  label,
  rows = 4,
  showBrandLoader = true,
}: ListingSkeletonProps) {
  return (
    <div
      aria-busy="true"
      className={styles.skeletonList}
      role="status"
    >
      <span className={styles.srOnly}>Loading {label}...</span>
      {showBrandLoader && <BrandLoader />}
      <SkeletonRows rows={rows} />
    </div>
  );
}

export function DashboardOverviewSkeleton() {
  return (
    <div
      aria-busy="true"
      className={styles.overviewLoading}
      role="status"
    >
      <span className={styles.srOnly}>Loading your account overview...</span>
      <BrandLoader />
      <div className={styles.overviewSkeletonWelcome}>
        <div>
          <span className={`${styles.skeletonBlock} ${styles.skeletonEyebrow}`} />
          <span className={`${styles.skeletonBlock} ${styles.skeletonHeading}`} />
          <span className={`${styles.skeletonBlock} ${styles.skeletonBody}`} />
        </div>
        <span className={`${styles.skeletonBlock} ${styles.skeletonId}`} />
      </div>

      <div className={styles.overviewSkeletonAccount}>
        <div className={styles.overviewSkeletonDetails}>
          <span className={`${styles.skeletonBlock} ${styles.skeletonBody}`} />
          <span className={`${styles.skeletonBlock} ${styles.skeletonBalance}`} />
          <span className={`${styles.skeletonBlock} ${styles.skeletonWide}`} />
          <span className={`${styles.skeletonBlock} ${styles.skeletonProgress}`} />
        </div>
        <span className={`${styles.skeletonBlock} ${styles.skeletonBankCard}`} />
      </div>

      <div className={styles.overviewSkeletonMetrics} aria-hidden="true">
        {Array.from({ length: 4 }, (_, index) => (
          <div className={styles.overviewSkeletonMetric} key={index}>
            <span className={`${styles.skeletonBlock} ${styles.skeletonBody}`} />
            <span className={`${styles.skeletonBlock} ${styles.skeletonMetricValue}`} />
            <span className={`${styles.skeletonBlock} ${styles.skeletonMedium}`} />
          </div>
        ))}
      </div>

      <section className={`${styles.overviewPanel} ${styles.overviewSkeletonPanel}`}>
        <div className={styles.skeletonPanelHeader} aria-hidden="true">
          <span className={`${styles.skeletonBlock} ${styles.skeletonBody}`} />
          <span className={`${styles.skeletonBlock} ${styles.skeletonHeading}`} />
        </div>
        <div aria-hidden="true" className={styles.skeletonActionGrid}>
          {Array.from({ length: 4 }, (_, index) => (
            <div className={styles.skeletonAction} key={index}>
              <span className={`${styles.skeletonBlock} ${styles.skeletonActionIcon}`} />
              <span className={`${styles.skeletonBlock} ${styles.skeletonMedium}`} />
            </div>
          ))}
        </div>
      </section>

      <section className={`${styles.overviewPanel} ${styles.overviewSkeletonPanel}`}>
        <div className={styles.skeletonPanelHeader} aria-hidden="true">
          <span className={`${styles.skeletonBlock} ${styles.skeletonBody}`} />
          <span className={`${styles.skeletonBlock} ${styles.skeletonHeading}`} />
        </div>
        <SkeletonRows rows={4} />
      </section>
    </div>
  );
}
