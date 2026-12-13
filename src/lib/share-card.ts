import type { Food } from "../types";
import logoUrl from "../../Logo_Transparent.svg";
import locationIconUrl from "../../location_on.svg";
import upvoteIconUrl from "../assets/vote-up.svg";
import { uniqueImages } from "./review-images";

const width = 1080;
const height = 1620;
const cardInset = 60;
const padding = 40;
const left = cardInset + padding;
const contentWidth = width - 2 * left;
const ink = "#1b2732";
const fontFamily = '"Google Sans", Arial, sans-serif';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

async function loadFoodPhoto(food: Food) {
  for (const src of uniqueImages([food.photo, ...(food.photos ?? [])])) {
    const image = await loadImage(src).catch(() => null);
    if (image?.naturalWidth && image.naturalHeight) return image;
  }
  return null;
}

function drawCover(context: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, size: number) {
  const crop = Math.min(image.naturalWidth, image.naturalHeight);
  context.drawImage(image, (image.naturalWidth - crop) / 2, (image.naturalHeight - crop) / 2, crop, crop, x, y, size, size);
}

function wrapText(context: CanvasRenderingContext2D, value: string, maxWidth: number) {
  const lines: string[] = [];
  let line = "";
  const fits = (text: string) => context.measureText(text).width <= maxWidth;

  for (const word of value.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (fits(next)) {
      line = next;
      continue;
    }

    if (line) lines.push(line);
    line = "";
    if (fits(word)) {
      line = word;
      continue;
    }

    // Keep an oversized word within the card, including text without spaces.
    const characters = typeof Intl.Segmenter === "function"
      ? Array.from(new Intl.Segmenter().segment(word), ({ segment }) => segment)
      : Array.from(word);
    for (const character of characters) {
      if (line && !fits(line + character)) {
        lines.push(line);
        line = "";
      }
      line += character;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function layoutText(context: CanvasRenderingContext2D, value: string, weight: number, preferredSize: number, maxWidth: number, maxHeight: number) {
  let size = preferredSize;
  while (true) {
    const font = `${weight} ${size}px ${fontFamily}`;
    context.font = font;
    const lines = wrapText(context, value, maxWidth);
    const lineHeight = Math.ceil(size * 1.16);
    const height = lines.length * lineHeight;
    if (height <= maxHeight || size === 1) return { font, lines, lineHeight, height };
    size = Math.max(1, Math.floor(size * .94));
  }
}

function drawText(context: CanvasRenderingContext2D, text: ReturnType<typeof layoutText>, x: number, y: number, color: string) {
  context.font = text.font;
  context.fillStyle = color;
  context.textBaseline = "top";
  text.lines.forEach((line, index) => context.fillText(line, x, y + index * text.lineHeight));
}

export async function makeShareCard(food: Food): Promise<File> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Зураг үүсгэх боломжгүй байна.");

  const title = `${food.restaurant.replace(" · Жишээ мэдээлэл", "")} — ${food.name}`;
  const address = food.address && food.address !== "Хаяг баталгаажаагүй" ? food.address : food.city;
  const review = food.quote.trim() || food.originalReview?.body.trim();
  const quote = review ? `“${review}”` : "";
  const fontsReady = Promise.all([
    document.fonts?.load(`500 64px ${fontFamily}`, quote),
    document.fonts?.load(`600 54px ${fontFamily}`, title),
    document.fonts?.load(`400 36px ${fontFamily}`, `${address} 0123456789`),
  ]).catch(() => undefined);
  const [photo, locationIcon, upvoteIcon, logo] = await Promise.all([
    loadFoodPhoto(food),
    loadImage(locationIconUrl),
    loadImage(upvoteIconUrl),
    loadImage(logoUrl),
    fontsReady,
  ]);

  const quoteText = layoutText(context, quote, 500, 64, contentWidth - 2 * padding, photo ? 510 : 780);
  const titleText = layoutText(context, title, 600, 54, contentWidth, 140);
  const addressText = layoutText(context, address, 400, 36, contentWidth - 130, 102);
  const addressHeight = Math.max(56, addressText.height) + 52;
  const footerHeight = 94;
  const cardHeight = 2 * padding + contentWidth + 40 + titleText.height + 30 + addressHeight + 24 + footerHeight;
  const cardY = (height - cardHeight) / 2;
  const photoY = cardY + padding;
  const photoBottom = photoY + contentWidth;
  const quoteY = photoBottom - padding - quoteText.height;

  context.fillStyle = "#f6f9fc";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#fff";
  context.fillRect(cardInset, cardY, width - 2 * cardInset, cardHeight);

  if (photo) {
    drawCover(context, photo, left, photoY, contentWidth);
    if (quote) {
      const shadeY = Math.min(photoY + contentWidth * .4, quoteY - padding);
      const shade = context.createLinearGradient(0, shadeY, 0, photoBottom);
      shade.addColorStop(0, "#1b273200");
      shade.addColorStop(.24, "#1b2732b8");
      shade.addColorStop(1, "#1b2732ed");
      context.fillStyle = shade;
      context.fillRect(left, shadeY, contentWidth, photoBottom - shadeY);
    }
  } else {
    context.fillStyle = "#f5f5f5";
    context.fillRect(left, photoY, contentWidth, contentWidth);
  }
  drawText(context, quoteText, left + padding, quoteY, photo ? "#fff" : "#000");

  const titleY = photoBottom + 40;
  const addressY = titleY + titleText.height + 30;
  const addressCenter = addressY + addressHeight / 2;
  drawText(context, titleText, left, titleY, ink);
  context.strokeStyle = "#ef6b4a";
  context.lineWidth = 3;
  context.setLineDash([14, 14]);
  context.strokeRect(left, addressY, contentWidth, addressHeight);
  context.setLineDash([]);
  context.drawImage(locationIcon, left + 26, addressCenter - 28, 56, 56);
  drawText(context, addressText, left + 104, addressCenter - addressText.height / 2, ink);

  const footerCenter = addressY + addressHeight + 24 + footerHeight / 2;
  const votes = String(food.upvotes ?? 0);
  context.font = `400 32px ${fontFamily}`;
  const badgeWidth = 25 + 44 + 12 + context.measureText(votes).width + 25;
  context.fillStyle = "#f0f3f5";
  context.beginPath();
  context.roundRect(left, footerCenter - 40, badgeWidth, 80, 40);
  context.fill();
  context.drawImage(upvoteIcon, left + 25, footerCenter - 22, 44, 44);
  context.fillStyle = "#1f3347";
  context.textBaseline = "middle";
  context.fillText(votes, left + 81, footerCenter);

  const logoWidth = logo.naturalWidth * footerHeight / logo.naturalHeight;
  context.drawImage(logo, left + contentWidth - logoWidth, footerCenter - footerHeight / 2, logoWidth, footerHeight);

  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Зураг үүсгэх боломжгүй байна.");
  return new File([blob], `tastechek-${food.id}.png`, { type: "image/png" });
}
