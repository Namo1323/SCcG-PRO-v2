@import "tailwindcss";

@theme {
  --animate-shimmer: shimmer 3s linear infinite;
  --animate-sweep: sweep 4s ease-in-out infinite;

  @keyframes shimmer {
    from {
      background-position: 200% center;
    }
    to {
      background-position: -200% center;
    }
  }

  @keyframes sweep {
    0% {
      left: -100%;
    }
    50% {
      left: 200%;
    }
    100% {
      left: 200%;
    }
  }
}
