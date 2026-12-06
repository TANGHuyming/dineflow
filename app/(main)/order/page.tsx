import { Suspense } from "react";
import OrderSkeleton from "@/components/OrderSkeleton";
import OrderView from "@/views/OrderView";

export default function OrderPage() {
  return (
    <Suspense fallback={<OrderSkeleton />}>
      <OrderView />
    </Suspense>
  );
}
