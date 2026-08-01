import Link from "next/link";
import styles from "./workspace-nav.module.css";

const links = [["Dashboard","/dashboard"],["Analytics","/analytics"],["Follow-up","/followup-center"],["Review","/review-center"],["Draft Review","/draft-review"],["Send Review","/send-review"],["Sync Review","/sync-review"]] as const;
export function WorkspaceNav({current}:{current?:string}) { return <nav className={styles.nav} aria-label="Creator Operations"><Link href="/" className={styles.brand}><b>R</b><span>Creator Ops</span></Link><div>{links.map(([label,href])=><Link key={href} href={href} aria-current={current===label?"page":undefined}>{label}</Link>)}</div></nav>; }
export const workspaceRoutes = links;
