# Орой? — MVP

React + Vite дээр Figma-ийн одоогийн mobile-first дэлгэцүүдийг хэрэгжүүлэв. Дэлгэцүүд: нүүр, хайлтын шүүлтүүр, үр дүнгийн жагсаалт, хоолны дэлгэрэнгүй, сэтгэгдэл нэмэх, шошго нэмэх, амжилтын modal.

## Локал хөгжүүлэлт

```sh
npm install
npm run dev
```

Локал хаяг: `http://localhost:5173`. Зөвхөн dev орчинд Supabase тохируулаагүй үед Figma-ийн жишээ жагсаалт харагдана. Production-д холболтын алдаа гарвал жишээ дата үзүүлэхгүй, дахин оролдох боломж харуулна. Жишээ дата дээр хийсэн санал, сэтгэгдэл хадгалагдахгүй.

## Supabase болон Google нэвтрэлт

1. Supabase төсөл үүсгээд `supabase/migrations/` дахь SQL файлуудыг нэрийн өсөх дарааллаар ажиллуул.
2. Project URL болон Publishable key-г `.env.local` файлд нэм:

   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
   ```

3. Supabase Authentication-д Google provider асааж, Google OAuth Web client-ийн Client ID/Secret-ийг Supabase-д холбо.
4. Supabase Auth URL Configuration-д `http://localhost:5173` болон баталсан production origin-ийг зөвшөөр.
5. Тохиргооны дараа dev серверийг дахин асаа.

[Supabase-ийн Google sign-in заавар](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).

Үзэх, хайх, хоолны жагсаалт нээхэд нэвтрэхгүй. Хоол/сэтгэгдэлд reaction өгөх, шинэ шошго нэмэх, сэтгэгдэл болон хариу нийтлэхэд Google нэвтэрнэ. Шүүмжийн form-оор шинэ хоол, ресторан, хаяг болон сэтгэгдлийг хамтад нь нэмнэ. Хоол, шошгоны үнэлгээний зураглал Figma-ийн дагуу reaction хэлбэртэй; нэг хэрэглэгч нэг шошгонд нэг удаа санал өгнө.

## Дата ба зураг

`src/data/demo.ts` дахь жишээ картууд нь Figma дэлгэцийн текст, үнийн жишээг харуулахад зориулагдсан; бодит ресторан, үнэ, хаяг, үнэлгээний эх сурвалж биш. Figma-ийн asset-уудыг татаж аваагүй. Картын зурагт орлуулах Unsplash зураг ашиглаж байна; бодит дата нэмэх үед эзэмшигчийн зөвшөөрөлтэй зургаар солино.

Байршлын “Надтай ойр” товчийг дарахад браузерын байршлын зөвшөөрөл хүснэ. Зай, алхах хугацаа нь координат байвал ойролцоогоор бодогдоно.

Supabase-ийн нийтэд нээлттэй хүснэгтүүдэд Row Level Security идэвхтэй. Google identity бүр Supabase-д тусдаа account үүсгэнэ; нэг хүн хэд хэдэн Google identity хэрэглэж болох тул нэг хүн-нэг account-ыг баталгаатай хангахгүй.

## Найдвартай ажиллагааны шалгалт

`npm test` нь тусгаарласан PostgreSQL (PGlite) дээр migration, RLS эрх, transaction rollback, давтан нийтлэлтийн idempotency, 1,100 саналын тоолол, top 9, feed болон сэтгэгдлийн хуудаслалтыг шалгана. Production өгөгдөлд хүрэхгүй. `npm run build` нь TypeScript болон production bundle-ийг шалгана.

Шүүмжийн зураг upload хийгдсэний дараа ресторан, хоол, шүүмжийг нэг database transaction-аар хадгална. Баталгаатай алдаа гарвал upload-уудыг цэвэрлэнэ. Серверийн хариу тасарвал зураг болон хүсэлтийн ID-г хадгалж, ижил мэдээллээр дахин оролдоход давхардал үүсгэхгүй. Хуудсаа шинэчилсэн бол өмнөх зургуудыг дахин сонгох шаардлагатай. Хариу нь тодорхойгүй, орхигдсон оролдлогын зурагт автомат хугацаат цэвэрлэгээ одоогоор байхгүй.

Production frontend нийтлэхээс өмнө `202612040001`–`202612040003` migration-уудыг ажиллуулсан байх шаардлагатай.

## Шүүмжийн газрын зураг дээрх байршил

Шинэ шүүмжийн form дотор газрын зураг болон хаягийн тайлбарын талбар байнга харагдана. Газрын нэрээр хайхад OpenStreetMap өгөгдөлтэй Photon хайлт ажиллана. Илэрц олдохгүй байсан ч зураг дээр цэг дарж сонгож болно. Гараар цэг сонгосон үед хаягийн тайлбар заавал бичнэ. Хаягийн тайлбарыг зөвхөн хэрэглэгч бичнэ; нийтэлсний дараа тухайн хоолны картанд харагдана. `VITE_GOOGLE_MAPS_API_KEY` тохируулсан үед Google Maps JavaScript API болон Places API (New)-ийн санал болголтыг ашиглана. Түлхүүр байхгүй эсвэл Google зураг ачаалагдахгүй үед Leaflet/OpenStreetMap газрын зураг, Photon хайлт ажиллана; Photon түр ажиллахгүй үед баазад байгаа рестораны хайлт руу шилжинэ. Нийтийн Photon серверийн ачааллын хязгаарыг харгалзан хайлт зөвхөн товч дарахад хийгдэнэ. Өөр Photon сервер ашиглах бол `VITE_PHOTON_SEARCH_URL`, OpenStreetMap хавтангийн үйлчилгээ солих бол `VITE_MAP_TILE_URL`-ийг тохируулна. Одоо байгаа рестораны координат хоосон үед анхны сонгосон цэгээр нэг удаа бөглөнө. Production нийтлэхийн өмнө `202612050001_review_locations.sql`, `202612050002_review_address_description.sql`, `202612050003_bind_review_address_to_receipt.sql` migration-уудыг ажиллуулна.

Google Maps түлхүүр авахдаа Google Cloud төсөлдөө Billing холбож, **Maps JavaScript API** болон **Places API (New)**-ийг идэвхжүүлнэ. Google Maps Platform → Keys & Credentials → Create credentials → API key замаар түлхүүр үүсгэнэ. Application restrictions-д **Websites** сонгож, production домэйн болон ашигладаг localhost origin-уудаа нэмнэ. API restrictions-д зөвхөн **Maps JavaScript API** ба **Places API (New)**-ийг сонгоно. Түлхүүр браузерт ил харагдах тул `VITE_GOOGLE_MAPS_API_KEY` нь Vercel-д **Config** variable байх ёстой; HTTP referrer ба API хязгаарлалт заавал хийнэ. Google Maps болон Places хэрэглээ тус тусдаа төлбөртэй байж болдог тул Google Cloud-д төсөв, quota alert тавина.
