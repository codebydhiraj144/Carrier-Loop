import Head from "next/head";
import Image from "next/image";
import { useRouter } from "next/router";
import styles from "@/styles/Home.module.css";
import UserLayout from "@/layout/UserLayout";

export default function Home() {
  const router = useRouter();

  return (
    <UserLayout>
      {/* Page metadata */}
      <Head>
        <title>ProConnect</title>
        <meta name="description" content="A True social media platform" />
      </Head>

      {/* Landing hero container */}
      <div className={styles.container}>
        <div className={styles.mainContainer}>
          {/* Value proposition and primary CTA */}
          <div className={styles.mainContainer__left}>
            <p>connect with your friends without exaggeration</p>
            <p>A True social media platform, with stories no blufs !</p>

            <button
              type="button"
              onClick={() => router.push("/login")}
              className={styles.Buttonjoin}
            >
              Join Now
            </button>
          </div>

          {/* Hero illustration */}
          <div className={styles.mainContainer__right}>
            <Image
              src="/images/logo.png"
              alt="connecting people illustration"
              width={500}
              height={400}
              priority
            />
          </div>
        </div>
      </div>
    </UserLayout>
  );
}