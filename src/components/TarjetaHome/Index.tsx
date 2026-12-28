import { Link } from "react-router-dom"
import styles from "./TarjetaHome.module.css"
import { useEffect, useState } from "react";
import { FaRegHeart } from "react-icons/fa";
import { FaHeart } from "react-icons/fa";
import { formatPrice } from "../../utils/precios";

type Props = {
    imagen: string;
    nombreProducto: string;
    slug: string;
    clase?: string
    id?: number
    precio?: number | null
    precioAnterior?: number | null
    handleFavoritos?: (id: number) => void
}

function TarjetaHome({imagen, nombreProducto, slug, clase="", handleFavoritos, id=-1, precio, precioAnterior}: Props) { 
    const [nombreUpercase, setNombreUpercase] = useState("")  
    const [click, setClick] = useState(false)

    const [idFavoritos] = useState<number[]>(() => {
      const datosLS = localStorage.getItem("Favoritos");
      if (!datosLS) return []; 
      try {
        return JSON.parse(datosLS); 
      } catch {
        return []; 
      }
    });
    
    useEffect(() => {
      setClick(idFavoritos.includes(id))
    }, [id, idFavoritos])

    useEffect(() => {
      setNombreUpercase(nombreProducto.toUpperCase())
    }, [nombreProducto])

    const clickIcon = () => {
      setClick(!click)
    }

  return (
        <div className={styles[clase ? clase : "tarjetaHome__container"]}>
          <div className={styles["tarjetaHome__img-container"]}>
            <Link to={`/producto/${slug}`} className={styles["tarjetaHome__link-img"]}>
              <img src={imagen} className={styles.tarjetaHome__img} alt="Vista previa imagen de Vestido" loading="lazy" />
            </Link>
              <button className={styles.tarjetaHome__like}>
                {click ?
                 <FaHeart className={styles.tarjetaHome__iconOn} onClick={()=>{handleFavoritos?.(id); clickIcon()}}/>
                : <FaRegHeart className={styles.tarjetaHome__icon} onClick={()=>{handleFavoritos?.(id); clickIcon()}} />
              } 
               </button>
          </div>
          <div className={styles["tarjetaHome__p-container"]}>
            <Link to={`/producto/${slug}`} className={styles.tarjetaHome__link}>
                <p className={styles.tarjetaHome__name}>{nombreUpercase}</p>
            </Link>
            {typeof precio === "number" && Number.isFinite(precio) && (
              <p className={styles.tarjetaHome__priceRow}>
                {typeof precioAnterior === "number" && Number.isFinite(precioAnterior) && precioAnterior > precio && (
                  <span className={styles.tarjetaHome__priceAntes}>{formatPrice(precioAnterior)}</span>
                )}
                <span
                  className={
                    typeof precioAnterior === "number" && precioAnterior > precio
                      ? styles.tarjetaHome__priceOferta
                      : styles.tarjetaHome__price
                  }
                >
                  {formatPrice(precio)}
                </span>
              </p>
            )}
          </div>
        </div>
  )
}

export default TarjetaHome