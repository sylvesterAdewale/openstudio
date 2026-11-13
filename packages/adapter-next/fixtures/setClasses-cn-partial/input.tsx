export function Card({ className, ...props }: Props) {
  return (
    <div
      data-slot="card"
      className={cn("flex flex-col gap-6 rounded-xl py-6", className)}
      {...props}
    />
  );
}
