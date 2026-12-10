import type { Food } from "../types";
import logoUrl from "../../Logo_Transparent.svg";
import locationIconUrl from "../../location_on.svg";
import upvoteIconUrl from "../assets/vote-up.svg";

const width = 1080;
const height = 1620;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

function cover(context: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight);
  const sourceWidth = w / scale;
  const sourceHeight = h / scale;
  context.drawImage(image, (image.naturalWidth - sourceWidth) / 2, (image.naturalHeight - sourceHeight) / 2, sourceWidth, sourceHeight, x, y, w, h);
}

function lines(context: CanvasRenderingContext2D, value: string, maxWidth: number, maxLines: number) {
  const words = value.trim().split(/\s+/).filter(Boolean);
  const result: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (context.measureText(next).width <= maxWidth || !line) { line = next; continue; }
    result.push(line);
    line = word;
    if (result.length === maxLines - 1) break;
  }
  if (line && result.length < maxLines) {
    const remaining = words.join(" ");
    const used = result.join(" ");
    let tail = used ? remaining.slice(used.length).trim() : remaining;
    const truncated = context.measureText(tail).width > maxWidth;
    while (tail && context.measureText(`${tail}${truncated ? "…" : ""}`).width > maxWidth) tail = tail.slice(0, -1);
    result.push(`${tail.trimEnd()}${truncated ? "…" : ""}`);
  }
  return result;
}

export async function makeShareCard(food: Food): Promise<File> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Зураг үүсгэх боломжгүй байна.");

  context.fillStyle = "#f6f9fc";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#fff";
  context.fillRect(60, 60, 960, 1500);

  const photo = food.photo ? await loadImage(food.photo).catch(() => null) : null;
  if (photo) cover(context, photo, 100, 100, 880, 960);
  else {
    context.fillStyle = "#f5f5f5";
    context.fillRect(100, 100, 880, 960);
  }

  if (photo) {
    const shade = context.createLinearGradient(0, 540, 0, 1060);
    shade.addColorStop(0, "#1b273200");
    shade.addColorStop(1, "#1b2732e8");
    context.fillStyle = shade;
    context.fillRect(100, 540, 880, 520);
  }
  context.fillStyle = photo ? "#fff" : "#000";
  context.font = "500 64px Arial, sans-serif";
  const quote = food.quote.trim() || food.originalReview?.body.trim() || "";
  const quoteLines = lines(context, `“${quote}”`, 790, 4);
  const quoteY = 1020 - (quoteLines.length - 1) * 78;
  quoteLines.forEach((line, index) => context.fillText(line, 140, quoteY + index * 78));

  context.fillStyle = "#1b2732";
  context.font = "600 57px Arial, sans-serif";
  lines(context, `${food.restaurant.replace(" · Жишээ мэдээлэл", "")} — ${food.name}`, 880, 2)
    .forEach((line, index) => context.fillText(line, 100, 1150 + index * 67));

  context.strokeStyle = "#ef6b4a";
  context.lineWidth = 3;
  context.setLineDash([14, 14]);
  context.strokeRect(100, 1290, 880, 130);
  context.setLineDash([]);
  const locationIcon = await loadImage(locationIconUrl);
  context.drawImage(locationIcon, 126, 1327, 56, 56);
  context.fillStyle = "#1b2732";
  context.font = "36px Arial, sans-serif";
  const address = food.address && food.address !== "Хаяг баталгаажаагүй" ? food.address : food.city;
  lines(context, address, 750, 1).forEach(line => context.fillText(line, 205, 1373));

  context.fillStyle = "#f0f3f5";
  context.beginPath();
  context.roundRect(100, 1435, 220, 85, 42);
  context.fill();
  const upvoteIcon = await loadImage(upvoteIconUrl);
  context.drawImage(upvoteIcon, 130, 1455, 44, 44);
  context.fillStyle = "#1f3347";
  context.font = "32px Arial, sans-serif";
  context.fillText(String(food.upvotes ?? 0), 186, 1498);

  const logo = await loadImage(logoUrl).catch(() => null);
  if (logo) context.drawImage(logo, 810, 1440, 150, 90);
  else { context.font = "bold 38px Arial, sans-serif"; context.fillText("TasteChek", 785, 1492); }

  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Зураг үүсгэх боломжгүй байна.");
  return new File([blob], `tastechek-${food.id}.png`, { type: "image/png" });
}
