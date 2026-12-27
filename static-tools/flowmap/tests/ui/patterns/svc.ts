type H = (q: string) => void;
class Scanner {
  private h: H | null = null;
  subscribe(h: H): () => void {
    this.h = h;
    return () => {
      this.h = null;
    };
  }
}
export const scanner = new Scanner();
