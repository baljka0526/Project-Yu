# Орой? — MVP

React + Vite дээр Figma-ийн одоогийн mobile-first дэлгэцүүдийг хэрэгжүүлэв. Дэлгэцүүд: нүүр, хайлтын шүүлтүүр, үр дүнгийн жагсаалт, хоолны дэлгэрэнгүй, сэтгэгдэл нэмэх, шошго нэмэх, амжилтын modal.

## Локал хөгжүүлэлт

```sh
npm install
npm run dev
```

Локал хаяг: `http://localhost:5173`. Supabase тохируулаагүй үед Figma-ийн жишээ жагсаалт харагдана. Жишээ дата дээр хийсэн санал, сэтгэгдэл хадгалагдахгүй.

## Supabase болон Google нэвтрэлт

1. Supabase төсөл үүсгээд `supabase/migrations/202612010001_initial_schema.sql`-ийг SQL Editor дээр ажиллуул.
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
