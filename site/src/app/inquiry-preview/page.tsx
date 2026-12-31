import { Suspense } from "react";
import { Review } from "@/components/inquiry/Review";
export const metadata = { title: "询盘测试中心", robots: { index:false, follow:false } };
export default function Page(){ return <Suspense fallback={null}><Review/></Suspense>; }
