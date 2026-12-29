import styles from "./loading.module.css";

export default function Loading() {
  return (
    <main className={styles.page} aria-busy="true" aria-label="Loading football highlights">
      <div className={styles.heading} />
      <div className={styles.filters} aria-hidden="true">
        {Array.from({ length: 5 }, (_, index) => <i key={index} />)}
      </div>
      <div className={styles.grid} aria-hidden="true">
        {Array.from({ length: 6 }, (_, index) => (
          <div className={styles.card} key={index}>
            <div className={styles.media} />
            <div className={styles.copy}><i /><i /><i /></div>
          </div>
        ))}
      </div>
    </main>
  );
}
