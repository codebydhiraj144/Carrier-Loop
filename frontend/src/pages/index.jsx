import { useEffect, useState } from "react";
import Head from "next/head";
import Image from "next/image";
import { useRouter } from "next/router";
import styles from "@/styles/Home.module.css";
import UserLayout from "@/layout/UserLayout";

export default function Home() {
  const router = useRouter();
  const [workspaceHref, setWorkspaceHref] = useState("");

  useEffect(() => {
    try {
      const token = localStorage.getItem("token");
      if (!token) return;
      const role = String(localStorage.getItem("role") || "").toLowerCase();
      setWorkspaceHref(
        role === "recruiter" ? "/recruiter/dashboard" : "/dashboard"
      );
    } catch (_) {}
  }, []);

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
              A social and career network built on real profiles, direct hiring,
              and no bluffs.
            </p>

            <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => router.push(workspaceHref || "/login")}
                className={styles.Buttonjoin}
              >
                {workspaceHref ? "Open Workspace" : "Join Now"}
              </button>

              {workspaceHref && (
                <button
                  type="button"
                  onClick={() => router.push("/login")}
                  className={styles.secondaryBtn}
                >
                  Switch Account
                </button>
              )}
            </div>

            <div className={styles.proofRow}>
              <span className={styles.proofChip}>Real Profiles</span>
              <span className={styles.proofChip}>Direct Hiring</span>
              <span className={styles.proofChip}>PDF Resumes</span>
            </div>
          </div>

          <div className={styles.mainContainer__right}>
            <Image
              src="/images/logo.png"
              alt="CareerLoop connecting people illustration"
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