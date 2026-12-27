import Head from "next/head";
import Image from "next/image";
import { useRouter } from "next/router";
import styles from "@/styles/Home.module.css";
import UserLayout from "@/layout/UserLayout";

export default function Home() {
  const router = useRouter();

  return (
    <UserLayout>
      <Head>
        <title>CareerLoop</title>
        <meta
          name="description"
          content="A social and career network built on real profiles, direct hiring, and no bluffs."
        />
      </Head>

      <div className={styles.container}>
        <div className={styles.mainContainer}>
          <div className={styles.mainContainer__left}>
            <h1 className={styles.heroTitle}>
              Connect with real people, without the hype
            </h1>
            <p className={styles.heroSubtitle}>
              A social and career network built on real profiles, direct hiring, and no bluffs.
            </p>

            <button
              type="button"
              onClick={() => router.push("/login")}
              className={styles.Buttonjoin}
            >
              Join Now
            </button>

            <div className={styles.proofRow}>
              <span className={styles.proofChip}>Real Profiles</span>
              <span className={styles.proofChip}>Direct Hiring</span>
              <span className={styles.proofChip}>PDF Resumes</span>
            </div>
          </div>

          <div className={styles.mainContainer__right}>
            <Image
              src="/images/logo.png"
              alt="connecting people illustration"
              width={500}
              height={400}
              sizes="(max-width: 768px) 92vw, 500px"
              priority
              className={styles.heroImage}
            />
          </div>
        </div>
      </div>
    </UserLayout>
  );
}