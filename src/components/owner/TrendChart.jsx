"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui";

// recharts (the heaviest bundle) loads only when a chart is drawn, after the page (Fixes 02, 5.7).
export default dynamic(() => import("@/components/owner/TrendChartView"), { ssr: false, loading: () => <Skeleton className="h-64" /> });
