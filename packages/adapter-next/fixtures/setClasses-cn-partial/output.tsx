export function Card({ className, ...props }: Props) {
  return (
    <div
      data-slot="card"
      className={cn("flex flex-col rounded-xl py-6 gap-4", className)}
      {...props}
    />
  );
}
